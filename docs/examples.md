# Example figures

Copy any of these into a note. They're written to show the notation, not as syllabus
references: check the steps against your own teacher or syllabus before relying on them.

Each example names the features it shows.

## Ballroom

### Waltz: closed change
*Forward travel, natural heel-toe footwork, `enter`/`exit`.*

```stepnote
figure: Closed change (RF)
dance: waltz
timing: 1 2 3
enter: DC
exit: DW
---
1 RF fwd   1
2 LF fs    2 align=DW
3 RF close 3
```

### Waltz: natural turn
*Turns with fractions, `three-quarter` and `reaching` sizes on the inside and outside of
the turn.*

```stepnote
figure: Natural turn
dance: waltz
enter: DW
exit: DC
---
| Turning steps 1–3
1 RF fwd:reaching 1 cbm
2 LF side         2 turn=1/4R
3 RF close        3 turn=1/8R
| Turning steps 4–6
4 LF back:3q 1 cbm
5 RF side:small 2 turn=3/8R pivot
6 LF close 3
```

### Foxtrot: feather step
*`S Q Q` rhythm, outside partner label, sway.*

```stepnote
figure: Feather step
dance: foxtrot
timing: SQQ
enter: DW
exit: DW
---
1 RF fwd S cbm rf=rise
2 LF fwd Q sway=L
3 RF fwd:long Q pos=OP note="outside partner"
```

### Tango: progressive link
*Tango flat footwork, `turn=` as degrees, `align=` to promenade.*

```stepnote
figure: Progressive link
dance: tango
timing: QQ
enter: DW
---
1 LF fwd       Q cbm
2 RF side:half Q align=DW pos=PP
```

### Quickstep: quarter turn to right
*Mixed slows and quicks, a chassé with `close`.*

```stepnote
figure: Quarter turn to right
dance: quickstep
timing: SQQS
enter: DW
exit: DWC      # backing diagonal centre
---
1 RF fwd   S cbm
2 LF side  Q turn=1/8R
3 RF close Q
4 LF side  S turn=1/8R
```

## Latin

### Rumba: basic movement
*`4-1` spanning count, `half` default size.*

```stepnote
figure: Rumba basic
dance: rumba
timing: 2 3 4-1
partner: split
---
| Forward half
1 LF fwd   2
2 RF ip    3
3 LF side  4-1
| Back half
4 RF back  2
5 LF ip    3
6 RF side  4-1
```

### Cha-cha: time step
*Chassé on the spot with `small` steps, `&` counts.*

```stepnote
figure: Time step
dance: cha-cha
size: small
---
1 LF xb    2
2 RF ip    3
3 LF side  4
4 RF close &
5 LF side  1
```

### Samba: whisk
*Samba `1a2` rhythm with `a`, `tiny` replace.*

```stepnote
figure: Whisk to right
dance: samba
timing: 1a2
---
1 RF side:half 1
2 LF xb:tiny   a fw=B
3 RF ip        2
```

### Jive: basic in place
*Triple steps, rock step, count spelling for a 6-count figure.*

```stepnote
figure: Jive basic in place
dance: jive
size: small
---
1 LF back  1
2 RF ip    2
3 LF side  3
4 RF close a
5 LF side  4
6 RF side  1
7 LF close a
8 RF side  2
```

## Social and line

### Salsa: basic on 1
*Three steps over four counts: the hold on 4 is the gap to count 5. The weight line is on, so
you can watch the rock steps transfer weight.*

```stepnote
figure: Salsa basic (on 1)
dance: salsa
draw: weight, arrows, numbers, counts, zones, marker
---
| Forward
1 LF fwd 1
2 RF ip  2
3 LF close 3
| Back
4 RF back 5
5 LF ip   6
6 RF close 7
```

### West Coast Swing: sugar push
*Anchor step with `xb`, a tap with `noweight`.*

```stepnote
figure: Sugar push
dance: west-coast-swing
---
1 LF back   1
2 RF back   2
3 LF fwd    3
4 RF close  4 noweight note="tap"
5 RF fwd    5
6 LF fwd    6
7 RF xb:small 7
8 LF ip     &
9 RF ip     8
```

### Line dance: vine and quarter turn
*Angles, a quarter turn, and the in-place view.*

```stepnote
figure: Vine right, quarter turn
dance: line
layout: in-place
---
1 RF 90deg 1
2 LF xb    2
3 RF 90deg 3
4 LF close 4 noweight
5 LF -90deg 5
6 RF xb    6
7 LF -45deg 7 turn=1/4L
8 RF close 8
```

### Star points with angles
*Body-relative angles at 45° steps.*

```stepnote
figure: Star points
dance: line
size: half
---
1 RF 45deg   1 noweight
2 RF close   2 noweight
3 RF 90deg   3 noweight
4 RF close   4 noweight
5 RF 135deg  5 noweight
6 RF close   6 noweight
7 RF 180deg  7 noweight
8 RF close   8
```

### Travelling vs rhythm sizes
*The same pattern at four sizes; compare the drawings.*

```stepnote
figure: Size ladder
dance: swing
---
| tiny
1 LF fwd:tiny 1
2 RF fwd:tiny 2
| half
3 LF fwd:half 3
4 RF fwd:half 4
| full
5 LF fwd:full 5
6 RF fwd:full 6
| reaching
7 LF fwd:reaching 7
8 RF fwd:reaching 8
```

## Routines

These figures are used by the routine below.

```stepnote
figure: Slow walks
dance: foxtrot
enter: LOD
exit: LOD
---
1 LF fwd S
2 RF fwd S
3 LF fwd S
4 RF fwd S
```

```stepnote
figure: Corner left
dance: foxtrot
enter: LOD
exit: C        # measured from the LOD at the start; the corner moves the LOD
---
1 LF fwd S turn=1/16L
2 RF fwd S turn=1/16L
3 LF fwd S turn=1/16L
4 RF fwd S turn=1/16L
```

```stepnote
routine: Foxtrot around the room
dance: foxtrot
room: 12x8
start: 1.5,1 LOD
---
[[Slow walks]] x3
[[Corner left]]
[[Slow walks]]
[[Corner left]]
[[Slow walks]] x2
```
